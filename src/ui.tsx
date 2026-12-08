import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Field } from './types'
import { RichText, htmlToText } from './RichText'

/* ---------- Иконки ---------- */
const svg = (d: ReactNode, size = 18) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)
export const Icon = {
  bell: svg(<><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>),
  bellOff: svg(<><path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5" /><path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /><path d="m2 2 20 20" /></>),
  dots: svg(<><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /><circle cx="5" cy="12" r="1" /></>),
  plus: svg(<><path d="M12 5v14" /><path d="M5 12h14" /></>),
  edit: svg(<><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" /></>),
  trash: svg(<><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></>),
  back: svg(<path d="m15 18-6-6 6-6" />),
  left: svg(<path d="m15 18-6-6 6-6" />, 16),
  right: svg(<path d="m9 18 6-6-6-6" />, 16),
  up: svg(<path d="m18 15-6-6-6 6" />, 16),
  down: svg(<path d="m6 9 6 6 6-6" />, 16),
  close: svg(<><path d="M18 6 6 18" /><path d="m6 6 12 12" /></>),
  columns: svg(<><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M9 3v18" /><path d="M15 3v18" /></>),
  fields: svg(<><path d="M4 6h16" /><path d="M4 12h10" /><path d="M4 18h7" /></>),
  logout: svg(<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></>),
  search: svg(<><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></>, 16),
  chart: svg(<><path d="M3 3v18h18" /><path d="M7 16v-3" /><path d="M12 16V8" /><path d="M17 16v-6" /></>, 16),
  sun: svg(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2m-7.07-2.93 1.41-1.41M17.66 6.34l1.41-1.41M2 12h2m16 0h2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41" /></>),
  moon: svg(<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />),
  send: svg(<><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></>),
  clock: svg(<><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></>, 14),
  expand: svg(<><path d="M15 3h6v6" /><path d="M9 21H3v-6" /><path d="M21 3l-7 7" /><path d="M3 21l7-7" /></>),
  shrink: svg(<><path d="M4 14h6v6" /><path d="M20 10h-6V4" /><path d="M14 10l7-7" /><path d="M3 21l7-7" /></>),
  check: svg(<path d="M20 6 9 17l-5-5" />, 14),
  spinner: <svg className="spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.2-8.56" /></svg>,
  folder: svg(<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />, 28),
}

/* ---------- Модальное окно ---------- */
export function Modal({ title, onClose, children, footer, wide, full, headExtra }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean
  /** Во весь экран */
  full?: boolean
  /** Дополнительные кнопки в заголовке (слева от «закрыть») */
  headExtra?: ReactNode
}) {
  useEffect(() => {
    // slashHandled — этим Esc закрыли меню «/» в редакторе, окно не закрываем
    const onKey = (e: KeyboardEvent & { slashHandled?: boolean }) => e.key === 'Escape' && !e.slashHandled && onClose()
    document.addEventListener('keydown', onKey)
    document.body.classList.add('no-scroll')
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('no-scroll') }
  }, [onClose])
  return (
    <div className={'backdrop' + (full ? ' full' : '')} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' wide' : '') + (full ? ' full' : '')} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h2>{title}</h2>
          <span className="grow" />
          {headExtra}
          <button className="icon-btn" onClick={onClose} aria-label="Закрыть" title="Закрыть (Esc)">{Icon.close}</button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

/* ---------- Всплывающее меню ---------- */
export function Popover({ onClose, children, className = '', anchor, width = 280 }: {
  onClose: () => void; children: ReactNode; className?: string
  /** Если задан — меню рисуется поверх страницы под этим элементом (не обрезается контейнером) */
  anchor?: DOMRect; width?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onDown = (e: Event) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose() }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    const t = setTimeout(() => document.addEventListener('pointerdown', onDown))
    document.addEventListener('keydown', onKey)
    if (anchor) window.addEventListener('resize', onClose)
    return () => {
      clearTimeout(t); document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onClose)
    }
  }, [onClose, anchor])
  const style = anchor ? {
    position: 'fixed' as const, width,
    top: Math.min(anchor.bottom + 6, window.innerHeight - 200),
    left: Math.max(8, Math.min(anchor.right - width, window.innerWidth - width - 8)),
  } : undefined
  const el = <div ref={ref} style={style} className={'popover ' + className} onClick={(e) => e.stopPropagation()}>{children}</div>
  return anchor ? createPortal(el, document.body) : el
}

/* ---------- Уведомления ---------- */
type ToastMsg = { id: number; text: string; error?: boolean }
let pushToast: (m: ToastMsg) => void = () => {}
export function toast(text: string, error = false) { pushToast({ id: Date.now() + Math.random(), text, error }) }
export function showError(e: unknown) {
  console.error(e)
  const msg = e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e)
  toast('Ошибка: ' + msg, true)
}
export function Toaster() {
  const [items, setItems] = useState<ToastMsg[]>([])
  useEffect(() => {
    pushToast = (m) => {
      setItems((x) => [...x, m])
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== m.id)), 4000)
    }
  }, [])
  return <div className="toasts">{items.map((t) => <div key={t.id} className={'toast' + (t.error ? ' error' : '')}>{t.text}</div>)}</div>
}

/** Перезагрузить данные, когда пользователь вернулся на вкладку (например, с телефона на ноутбук) */
export function useRefreshOnFocus(fn: () => void) {
  useEffect(() => {
    const h = () => document.visibilityState === 'visible' && fn()
    document.addEventListener('visibilitychange', h)
    return () => document.removeEventListener('visibilitychange', h)
  }, [fn])
}

/* ---------- Поля карточек ---------- */
export function FieldInput({ field, value, onChange }: { field: Field; value: unknown; onChange: (v: unknown) => void }) {
  const v = value ?? ''
  switch (field.type) {
    case 'textarea':
      return <RichText value={value} onChange={onChange} />
    case 'number':
      return <input type="number" value={String(v)} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} />
    case 'date':
      return <input type="date" value={String(v)} onChange={(e) => onChange(e.target.value || null)} />
    case 'checkbox':
      return (
        <label className="check">
          <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} /> Да
        </label>
      )
    case 'select':
      return (
        <select value={String(v)} onChange={(e) => onChange(e.target.value || null)}>
          <option value="">— не выбрано —</option>
          {field.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      )
    case 'url':
      return <input type="url" placeholder="https://" value={String(v)} onChange={(e) => onChange(e.target.value)} />
    default:
      return <input type="text" value={String(v)} onChange={(e) => onChange(e.target.value)} />
  }
}

export function isEmpty(v: unknown) {
  return v === undefined || v === null || v === '' || v === false
}

export function formatValue(field: Field, v: unknown): string {
  if (isEmpty(v)) return ''
  switch (field.type) {
    case 'checkbox': return '✓ ' + field.name
    case 'date': {
      const d = new Date(String(v) + 'T00:00:00')
      return isNaN(+d) ? String(v) : d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
    }
    case 'url':
      try { return new URL(String(v)).hostname } catch { return String(v) }
    case 'textarea': {
      const s = htmlToText(v)
      return s.length > 80 ? s.slice(0, 80) + '…' : s
    }
    default: return String(v)
  }
}

/** Склонение: plural(3, 'задача', 'задачи', 'задач') */
export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10, m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few
  return many
}

/* ---------- Тема ---------- */
export type Theme = 'light' | 'dark'
const THEME_KEY = 'task-tracker-theme'
export function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'))
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#191d25' : '#2563eb')
  }, [theme])
  const toggle = () => setTheme((t) => {
    const next = t === 'dark' ? 'light' : 'dark'
    try { localStorage.setItem(THEME_KEY, next) } catch { /* ignore */ }
    return next
  })
  return [theme, toggle]
}

/* ---------- Даты ---------- */
const pad = (n: number) => String(n).padStart(2, '0')
/** ISO → значение для <input type="datetime-local"> в местном времени */
export function toLocalInput(iso: string) {
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}
export function fromLocalInput(v: string) { return new Date(v).toISOString() }
export function formatDeadline(iso: string) {
  const d = new Date(iso)
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) })
    + ', ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })
}
/** 'overdue' — просрочено, 'soon' — меньше суток, '' — обычный */
export function deadlineState(iso: string | null, done: boolean): '' | 'overdue' | 'soon' {
  if (!iso || done) return ''
  const left = new Date(iso).getTime() - Date.now()
  return left < 0 ? 'overdue' : left < 86400000 ? 'soon' : ''
}

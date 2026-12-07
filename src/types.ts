export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox' | 'url'

export interface Project {
  id: string
  name: string
  position: number
  /** Статусы (колонки), задачи в которых считает колокольчик */
  bell_column_ids: string[]
  bell_enabled: boolean
  created_at: string
}

export interface Column {
  id: string
  project_id: string
  name: string
  color: string
  wip_limit: number | null
  position: number
  /** Финальный статус: задачи в нём считаются закрытыми, напоминания не отправляются */
  is_done: boolean
}

export interface Field {
  id: string
  project_id: string
  name: string
  type: FieldType
  options: string[]
  show_on_card: boolean
  position: number
}

export interface Task {
  id: string
  project_id: string
  column_id: string
  title: string
  field_values: Record<string, unknown>
  /** Срок выполнения (ISO) */
  deadline: string | null
  /** Когда напомнить в Telegram: '0' — в момент дедлайна, '1h', '6h', '12h', '1d', '2d', '3d' */
  reminders: string[]
  position: number
  created_at: string
  updated_at: string
}

export const FIELD_TYPES: { value: FieldType; label: string }[] = [
  { value: 'text', label: 'Строка' },
  { value: 'textarea', label: 'Многострочный текст' },
  { value: 'number', label: 'Число' },
  { value: 'date', label: 'Дата' },
  { value: 'select', label: 'Выпадающий список' },
  { value: 'checkbox', label: 'Флажок (да/нет)' },
  { value: 'url', label: 'Ссылка' },
]

export const COLORS = [
  '#64748b', '#3b82f6', '#06b6d4', '#22c55e', '#84cc16',
  '#f59e0b', '#f97316', '#ef4444', '#ec4899', '#8b5cf6',
]

export const REMINDERS: { value: string; label: string }[] = [
  { value: '3d', label: 'За 3 дня' },
  { value: '2d', label: 'За 2 дня' },
  { value: '1d', label: 'За 1 день' },
  { value: '12h', label: 'За 12 часов' },
  { value: '6h', label: 'За 6 часов' },
  { value: '1h', label: 'За 1 час' },
  { value: '0', label: 'В момент дедлайна' },
]
export const DEFAULT_REMINDERS = ['0']

export interface TelegramSettings {
  id: string // всегда 'main'
  bot_token: string | null
  chat_id: string | null
  enabled: boolean
  site_url: string | null
  timezone: string
}

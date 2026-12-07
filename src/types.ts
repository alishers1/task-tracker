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

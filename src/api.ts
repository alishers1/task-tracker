import { db, uid } from './store'
import type { Column, Field, Project, Task, TelegramSettings } from './types'

const byPos = <T extends { position: number }>(a: T[]) => a.sort((x, y) => x.position - y.position)
const now = () => new Date().toISOString()
const nextPos = (arr: { position: number }[]) => arr.reduce((m, x) => Math.max(m, x.position), -1) + 1

export const DEFAULT_COLUMNS = [
  { name: 'К выполнению', color: '#64748b', is_done: false },
  { name: 'В работе', color: '#3b82f6', is_done: false },
  { name: 'На проверке', color: '#f59e0b', is_done: false },
  { name: 'Готово', color: '#22c55e', is_done: true },
]

/** Старые записи (до добавления новых полей) приводим к полному виду */
const normCol = (c: Column): Column => ({ ...c, is_done: !!c.is_done })
const normTask = (t: Task): Task => ({ ...t, deadline: t.deadline ?? null, reminders: t.reminders ?? [] })

/** projectId -> columnId -> число задач */
export type Counts = Record<string, Record<string, number>>

export const api = {
  /* ---------- Проекты ---------- */
  async projects() {
    return byPos(await db.select('projects'))
  },
  async project(id: string) {
    return (await db.select('projects', { id }))[0] ?? null
  },
  async createProject(name: string): Promise<Project> {
    const existing = await db.select('projects', {}, 'id,position')
    const cols: Column[] = []
    const p: Project = {
      id: uid(), name, position: nextPos(existing),
      bell_column_ids: [], bell_enabled: true, created_at: now(),
    }
    DEFAULT_COLUMNS.forEach((c, i) =>
      cols.push({ id: uid(), project_id: p.id, name: c.name, color: c.color, wip_limit: null, position: i, is_done: c.is_done }))
    p.bell_column_ids = [cols[1].id] // по умолчанию колокольчик считает «В работе»
    await db.insert('projects', [p])
    await db.insert('board_columns', cols)
    await db.insert('task_fields', [
      { id: uid(), project_id: p.id, name: 'Описание', type: 'textarea', options: [], show_on_card: false, position: 0 },
    ])
    return p
  },
  updateProject: (id: string, patch: Partial<Project>) => db.update('projects', id, patch),
  async deleteProject(id: string) {
    await db.remove('tasks', { project_id: id })
    await db.remove('task_fields', { project_id: id })
    await db.remove('board_columns', { project_id: id })
    await db.remove('projects', { id })
  },
  async taskCounts(): Promise<Counts> {
    const rows = await db.select('tasks', {}, 'project_id,column_id')
    const c: Counts = {}
    for (const r of rows) {
      c[r.project_id] ??= {}
      c[r.project_id][r.column_id] = (c[r.project_id][r.column_id] ?? 0) + 1
    }
    return c
  },

  /* ---------- Колонки ---------- */
  async columns(projectId: string) {
    return byPos(await db.select('board_columns', { project_id: projectId })).map(normCol)
  },
  async createColumn(projectId: string, name: string, color = '#64748b'): Promise<Column> {
    const existing = await db.select('board_columns', { project_id: projectId })
    const c: Column = { id: uid(), project_id: projectId, name, color, wip_limit: null, position: nextPos(existing), is_done: false }
    await db.insert('board_columns', [c])
    return c
  },
  updateColumn: (id: string, patch: Partial<Column>) => db.update('board_columns', id, patch),
  /** moveTo — колонка, куда перенести задачи; null — удалить задачи вместе с колонкой */
  async deleteColumn(col: Column, moveTo: string | null) {
    const tasks = await db.select('tasks', { column_id: col.id })
    if (moveTo) {
      const target = await db.select('tasks', { column_id: moveTo })
      let pos = nextPos(target)
      for (const t of byPos(tasks)) await db.update('tasks', t.id, { column_id: moveTo, position: pos++ })
    } else {
      await db.remove('tasks', { column_id: col.id })
    }
    await db.remove('board_columns', { id: col.id })
    const p = await api.project(col.project_id)
    if (p && p.bell_column_ids.includes(col.id))
      await db.update('projects', p.id, { bell_column_ids: p.bell_column_ids.filter((x) => x !== col.id) })
  },
  async reorderColumns(cols: Column[]) {
    await Promise.all(cols.map((c, i) => (c.position !== i ? db.update('board_columns', c.id, { position: i }) : null)))
  },

  /* ---------- Поля карточек ---------- */
  async fields(projectId: string) {
    return byPos(await db.select('task_fields', { project_id: projectId }))
  },
  async createField(projectId: string, f: Pick<Field, 'name' | 'type' | 'options' | 'show_on_card'>): Promise<Field> {
    const existing = await db.select('task_fields', { project_id: projectId })
    const field: Field = { id: uid(), project_id: projectId, position: nextPos(existing), ...f }
    await db.insert('task_fields', [field])
    return field
  },
  updateField: (id: string, patch: Partial<Field>) => db.update('task_fields', id, patch),
  deleteField: (id: string) => db.remove('task_fields', { id }),
  async reorderFields(fields: Field[]) {
    await Promise.all(fields.map((f, i) => (f.position !== i ? db.update('task_fields', f.id, { position: i }) : null)))
  },

  /* ---------- Задачи ---------- */
  async tasks(projectId: string) {
    return byPos(await db.select('tasks', { project_id: projectId })).map(normTask)
  },
  async createTask(t: Pick<Task, 'project_id' | 'column_id' | 'title' | 'field_values' | 'deadline' | 'reminders'>): Promise<Task> {
    const inCol = await db.select('tasks', { column_id: t.column_id }, 'id,position')
    const task: Task = { id: uid(), position: nextPos(inCol), created_at: now(), updated_at: now(), ...t }
    await db.insert('tasks', [task])
    return task
  },
  updateTask: (id: string, patch: Partial<Task>) => db.update('tasks', id, { ...patch, updated_at: now() }),
  deleteTask: (id: string) => db.remove('tasks', { id }),
  async saveTaskOrder(changes: { id: string; column_id: string; position: number }[]) {
    await Promise.all(changes.map((c) => db.update('tasks', c.id, { column_id: c.column_id, position: c.position })))
  },

  /* ---------- Telegram ---------- */
  async telegram(): Promise<TelegramSettings | null> {
    return (await db.select('telegram_settings', { id: 'main' }))[0] ?? null
  },
  saveTelegram: (s: TelegramSettings) => db.upsert('telegram_settings', s),
}

/* ---------- Запросы к Telegram Bot API прямо из браузера ---------- */
async function tg<T>(token: string, method: string, body?: object): Promise<T> {
  const r = await fetch(`https://api.telegram.org/bot${token.trim()}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}),
  })
  const j = await r.json().catch(() => null)
  if (!j?.ok) throw new Error(j?.description ?? 'Telegram не ответил (HTTP ' + r.status + ')')
  return j.result as T
}
export const telegramApi = {
  me: (token: string) => tg<{ username: string; first_name: string }>(token, 'getMe'),
  /** Чаты, из которых боту недавно писали (чтобы узнать chat_id) */
  async chats(token: string) {
    const ups = await tg<{ message?: { chat: { id: number; type: string; title?: string; first_name?: string; last_name?: string; username?: string } } }[]>(token, 'getUpdates')
    const map = new Map<string, string>()
    for (const u of ups) {
      const c = u.message?.chat
      if (c) map.set(String(c.id), c.title ?? [c.first_name, c.last_name].filter(Boolean).join(' ') + (c.username ? ' (@' + c.username + ')' : ''))
    }
    return [...map].map(([id, name]) => ({ id, name }))
  },
  send: (token: string, chatId: string, text: string) =>
    tg(token, 'sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
}

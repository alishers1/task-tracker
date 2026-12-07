import { db, uid } from './store'
import type { Column, Field, Project, Task } from './types'

const byPos = <T extends { position: number }>(a: T[]) => a.sort((x, y) => x.position - y.position)
const now = () => new Date().toISOString()
const nextPos = (arr: { position: number }[]) => arr.reduce((m, x) => Math.max(m, x.position), -1) + 1

export const DEFAULT_COLUMNS = [
  { name: 'К выполнению', color: '#64748b' },
  { name: 'В работе', color: '#3b82f6' },
  { name: 'На проверке', color: '#f59e0b' },
  { name: 'Готово', color: '#22c55e' },
]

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
      cols.push({ id: uid(), project_id: p.id, name: c.name, color: c.color, wip_limit: null, position: i }))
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
    return byPos(await db.select('board_columns', { project_id: projectId }))
  },
  async createColumn(projectId: string, name: string, color = '#64748b'): Promise<Column> {
    const existing = await db.select('board_columns', { project_id: projectId })
    const c: Column = { id: uid(), project_id: projectId, name, color, wip_limit: null, position: nextPos(existing) }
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
    return byPos(await db.select('tasks', { project_id: projectId }))
  },
  async createTask(t: Pick<Task, 'project_id' | 'column_id' | 'title' | 'field_values'>): Promise<Task> {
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
}
